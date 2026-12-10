import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  BarChart3,
  ChevronDown,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PlayCircle,
  Settings,
  Sun,
  User,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { BrandLogo } from "../components/BrandLogo";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/interview/new", label: "Start Interview", icon: PlayCircle },
  { to: "/history", label: "Interview History", icon: History },
  { to: "/analytics", label: "Performance Analytics", icon: BarChart3 },
  { to: "/profile", label: "My Profile", icon: User },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function DashboardLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const initials = (user?.fullName || "U")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-sidebar text-sidebar-foreground border-r border-sidebar-border w-64">
      <div className="p-5 border-b border-sidebar-border">
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="inline-flex items-center mb-5 cursor-pointer transition-opacity duration-200 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 rounded-sm"
        >
          <BrandLogo />
        </Link>

        {/* Candidate Identity Card */}
        <div className="bg-card border border-border p-3 flex items-center gap-3">
          {user?.profilePicture ? (
            <img
              src={user.profilePicture}
              alt={user.fullName}
              className="w-10 h-10 rounded-full object-cover border border-[#eca8d6]/40"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-foreground text-background flex items-center justify-center text-xs font-mono font-semibold">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground truncate">{user?.fullName}</p>
            <p className="text-[11px] font-mono text-muted-foreground truncate">
              {user?.preferredField || "Candidate"}
            </p>
          </div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 text-sm transition-all border-l-2 ${
                  isActive
                    ? "bg-foreground/[0.06] text-foreground font-medium border-[#eca8d6]"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:bg-foreground/[0.03]"
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-sidebar-border">
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-mono text-rose-500 dark:text-rose-300 hover:bg-rose-500/10 transition"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 h-full">
            <SidebarContent />
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-3 p-1.5 bg-card border border-border text-foreground"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 border-b border-border bg-background/85 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 border border-border text-foreground hover:bg-accent"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-xs font-mono text-muted-foreground hidden sm:inline">
              CANDIDATE SESSION <span className="mx-1.5 text-border">/</span>{" "}
              <strong className="text-foreground font-sans">{user?.fullName}</strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/interview/new"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-foreground hover:bg-foreground/90 text-background text-xs sm:text-sm font-semibold transition"
            >
              <PlayCircle className="w-4 h-4" />
              <span>Start New Interview</span>
            </Link>

            <button
              onClick={toggleTheme}
              className="p-2 rounded-full border border-border hover:bg-accent transition"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-[#fbbf24]" />
              ) : (
                <Moon className="w-4 h-4 text-foreground" />
              )}
            </button>

            <div className="relative">
              <button
                onClick={() => setProfileMenuOpen((v) => !v)}
                className="flex items-center gap-2 px-2 py-1 rounded-full border border-border hover:bg-accent transition"
              >
                <span className="w-7 h-7 rounded-full bg-foreground text-background text-xs font-mono font-bold flex items-center justify-center">
                  {initials}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              </button>

              {profileMenuOpen && (
                <div
                  className="absolute right-0 mt-2 w-48 bg-popover text-popover-foreground border border-border shadow-2xl py-1 z-40"
                  onMouseLeave={() => setProfileMenuOpen(false)}
                >
                  <Link
                    to="/profile"
                    onClick={() => setProfileMenuOpen(false)}
                    className="block px-4 py-2 text-sm hover:bg-accent transition"
                  >
                    My Profile
                  </Link>
                  <Link
                    to="/settings"
                    onClick={() => setProfileMenuOpen(false)}
                    className="block px-4 py-2 text-sm hover:bg-accent transition"
                  >
                    Settings
                  </Link>
                  <button
                    onClick={handleLogout}
                    className="w-full text-left px-4 py-2 text-sm text-rose-500 dark:text-rose-300 hover:bg-rose-500/10 transition"
                  >
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 overflow-x-hidden p-4 sm:p-6 lg:px-8 lg:py-6 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
