import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  PiggyBank,
  Plus,
  PlusCircle,
  Search,
  Settings,
  User as UserIcon,
  X,
} from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import BrandLogo from "../components/BrandLogo";
import FinGChatbot from "../components/fin-g/FinGChatbot";
import NotificationDropdown from "../components/NotificationDropdown";
import ThemeToggle from "../components/ThemeToggle";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/dashboard/transactions", label: "Transactions", icon: ListOrdered },
  {
    to: "/dashboard/add-transaction",
    label: "Add Transaction",
    icon: PlusCircle,
  },
  { to: "/dashboard/budgets", label: "Budgets", icon: PiggyBank },
  { to: "/dashboard/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/dashboard/reports", label: "Reports", icon: FileSpreadsheet },
  { to: "/dashboard/settings", label: "Settings", icon: Settings },
];

const MOBILE_BOTTOM_TABS = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/dashboard/transactions", label: "Ledger", icon: ListOrdered },
  {
    to: "/dashboard/add-transaction",
    label: "Add",
    icon: Plus,
    isCenterAction: true,
  },
  { to: "/dashboard/budgets", label: "Budgets", icon: PiggyBank },
  { to: "/dashboard/analytics", label: "Analytics", icon: BarChart3 },
];

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const shouldReduceMotion = useReducedMotion();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const profileRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const handleLogout = async () => {
    await logout();
    showToast({
      title: "Logged Out",
      message: "You have been securely signed out of FINTRACK.",
      type: "info",
    });
    navigate("/login", { replace: true });
  };

  const handleGlobalSearch = (e) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q) {
      navigate(`/dashboard/transactions?search=${encodeURIComponent(q)}`);
    } else {
      navigate("/dashboard/transactions");
    }
    setMobileOpen(false);
  };

  const initials = (user?.name || "U")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");

  const renderNavLinks = (isMobile = false) => (
    <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => isMobile && setMobileOpen(false)}
            className={({ isActive }) =>
              `group flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                isActive
                  ? "bg-[#4361EE] text-white shadow-glow-blue"
                  : "text-[#718096] dark:text-slate-400 hover:text-[#101B3C] dark:hover:text-white hover:bg-[#F5F7FC] dark:hover:bg-white/10"
              }`
            }
          >
            <Icon className="w-5 h-5 shrink-0" />
            {(!collapsed || isMobile) && (
              <span className="truncate">{item.label}</span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F5F7FC] dark:bg-[#0A1128] text-[#101B3C] dark:text-white relative overflow-x-hidden">
      {/* Subtle Ambient Background Accents */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-40 -left-40 w-96 h-96 rounded-full bg-[#4361EE]/8 blur-3xl" />
        <div className="absolute bottom-0 right-0 w-96 h-96 rounded-full bg-[#13B887]/8 blur-3xl" />
      </div>

      {/* Desktop Sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 84 : 256 }}
        transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: "easeInOut" }}
        className="hidden lg:flex flex-col shrink-0 sticky top-0 h-screen z-30 border-r border-[#E7EBF3] dark:border-white/10 bg-white dark:bg-[#101B3C]"
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#E7EBF3] dark:border-white/10">
          <NavLink to="/dashboard" className="min-w-0">
            <BrandLogo collapsed={collapsed} />
          </NavLink>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="p-1.5 rounded-lg text-[#718096] hover:text-[#101B3C] dark:text-slate-400 dark:hover:text-white hover:bg-[#F5F7FC] dark:hover:bg-white/10 transition-colors"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        {renderNavLinks(false)}

        <div className="p-3 border-t border-[#E7EBF3] dark:border-white/10 space-y-2">
          {!collapsed && (
            <div className="px-3 py-2.5 rounded-xl bg-[#F5F7FC] dark:bg-[#16244C] border border-[#E7EBF3] dark:border-white/10 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#4361EE] to-[#13B887] text-white text-xs font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#101B3C] dark:text-white truncate">
                  {user?.name}
                </p>
                <p className="text-[10px] text-[#718096] dark:text-slate-400 truncate">
                  {user?.email}
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
          >
            <LogOut className="w-5 h-5 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </motion.aside>

      {/* Mobile Sidebar Drawer (for Reports, Settings, Quick Nav) */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-[#101B3C]/65 backdrop-blur-sm"
            />
            <motion.aside
              initial={shouldReduceMotion ? { opacity: 0 } : { x: "-100%" }}
              animate={{ opacity: 1, x: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { x: "-100%" }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.24, ease: "easeOut" }}
              className="relative z-10 w-72 max-w-[82vw] h-full flex flex-col bg-white dark:bg-[#101B3C] border-r border-[#E7EBF3] dark:border-white/10 shadow-2xl pt-safe pb-safe"
            >
              <div className="h-16 px-4 flex items-center justify-between border-b border-[#E7EBF3] dark:border-white/10">
                <BrandLogo />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-2 rounded-xl text-[#718096] hover:bg-[#F5F7FC] dark:hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {renderNavLinks(true)}
              <div className="p-3 border-t border-[#E7EBF3] dark:border-white/10">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
                >
                  <LogOut className="w-5 h-5" />
                  <span>Logout</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Top Navigation */}
        <header className="sticky top-0 z-20 pt-safe border-b border-[#E7EBF3] dark:border-white/10 bg-white/92 dark:bg-[#101B3C]/92 backdrop-blur-xl">
          <div className="h-16 px-4 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-white dark:bg-[#16244C] text-[#101B3C] dark:text-slate-200 active:scale-95 transition-transform"
              >
                <Menu className="w-5 h-5" />
              </button>

              <NavLink to="/dashboard" className="lg:hidden shrink-0">
                <BrandLogo size="sm" />
              </NavLink>

              <form
                onSubmit={handleGlobalSearch}
                className="hidden sm:flex items-center flex-1 max-w-md relative"
              >
                <Search className="w-4 h-4 text-[#718096] absolute left-3.5 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search transactions, categories, UPI..."
                  aria-label="Search transactions"
                  className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-[#F5F7FC] dark:bg-[#0A1128]/90 text-sm text-[#101B3C] dark:text-white placeholder:text-[#718096] focus:outline-none focus:ring-2 focus:ring-[#4361EE]/35 focus:border-[#4361EE] transition-all"
                />
              </form>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <ThemeToggle />
              <NotificationDropdown />

              {/* Profile Dropdown */}
              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((p) => !p)}
                  aria-label="Open profile menu"
                  className="flex items-center gap-2.5 p-1.5 pr-2 sm:pr-3 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-white dark:bg-[#16244C] hover:border-[#4361EE]/50 transition-colors"
                >
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#4361EE] to-[#13B887] text-white text-xs font-bold flex items-center justify-center">
                    {initials}
                  </div>
                  <div className="hidden md:block text-left leading-tight">
                    <p className="text-xs font-bold text-[#101B3C] dark:text-white max-w-[120px] truncate">
                      {user?.name}
                    </p>
                    <p className="text-[10px] text-[#718096] dark:text-slate-400 max-w-[120px] truncate">
                      {user?.email}
                    </p>
                  </div>
                </button>

                <AnimatePresence>
                  {profileMenuOpen && (
                    <motion.div
                      initial={
                        shouldReduceMotion
                          ? { opacity: 0 }
                          : { opacity: 0, y: 8, scale: 0.97 }
                      }
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={
                        shouldReduceMotion
                          ? { opacity: 0 }
                          : { opacity: 0, y: 6, scale: 0.97 }
                      }
                      transition={{ duration: shouldReduceMotion ? 0 : 0.16 }}
                      className="absolute right-0 mt-2 w-56 rounded-2xl border border-[#E7EBF3] dark:border-white/15 bg-white dark:bg-[#101B3C] shadow-fintrack-lg overflow-hidden z-50"
                    >
                      <div className="px-4 py-3 border-b border-[#E7EBF3] dark:border-white/10">
                        <p className="text-xs font-bold text-[#101B3C] dark:text-white truncate">
                          {user?.name}
                        </p>
                        <p className="text-[11px] text-[#718096] dark:text-slate-400 truncate">
                          {user?.email}
                        </p>
                      </div>
                      <div className="p-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            navigate("/dashboard/reports");
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#101B3C] dark:text-slate-200 hover:bg-[#F5F7FC] dark:hover:bg-white/10"
                        >
                          <FileSpreadsheet className="w-4 h-4 text-[#13B887]" />
                          Reports &amp; CSV Export
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            navigate("/dashboard/settings");
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#101B3C] dark:text-slate-200 hover:bg-[#F5F7FC] dark:hover:bg-white/10"
                        >
                          <UserIcon className="w-4 h-4 text-[#4361EE]" />
                          Profile &amp; Settings
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            handleLogout();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                        >
                          <LogOut className="w-4 h-4" />
                          Logout
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </header>

        {/* Mobile Search Bar */}
        <div className="sm:hidden px-4 pt-3">
          <form onSubmit={handleGlobalSearch} className="relative flex items-center">
            <Search className="w-4 h-4 text-[#718096] absolute left-3.5 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search transactions..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-white dark:bg-[#101B3C] text-sm text-[#101B3C] dark:text-white placeholder:text-[#718096] focus:outline-none focus:ring-2 focus:ring-[#4361EE]/40"
            />
          </form>
        </div>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Mobile & Android Native Bottom Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[#E7EBF3] dark:border-white/10 bg-white/95 dark:bg-[#101B3C]/95 backdrop-blur-xl pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-16 px-2 max-w-lg mx-auto">
          {MOBILE_BOTTOM_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.end
              ? location.pathname === tab.to
              : location.pathname.startsWith(tab.to);

            if (tab.isCenterAction) {
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  aria-label="Add transaction"
                  className="flex flex-col items-center justify-center -mt-4"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#4361EE] hover:bg-[#3651D4] text-white shadow-glow-blue flex items-center justify-center active:scale-95 transition-transform border-4 border-[#F5F7FC] dark:border-[#0A1128]">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-[10px] font-bold mt-0.5 ${
                      isActive
                        ? "text-[#4361EE]"
                        : "text-[#718096] dark:text-slate-400"
                    }`}
                  >
                    {tab.label}
                  </span>
                </NavLink>
              );
            }

            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className="flex flex-col items-center justify-center gap-0.5 py-1.5 active:scale-95 transition-transform"
              >
                <div
                  className={`px-3 py-1 rounded-full transition-colors ${
                    isActive
                      ? "bg-[#4361EE]/12 text-[#4361EE]"
                      : "text-[#718096] dark:text-slate-400"
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span
                  className={`text-[10px] font-semibold ${
                    isActive
                      ? "text-[#4361EE]"
                      : "text-[#718096] dark:text-slate-400"
                  }`}
                >
                  {tab.label}
                </span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* FIN-G Intelligent Financial Assistant */}
      <FinGChatbot />
    </div>
  );
}
