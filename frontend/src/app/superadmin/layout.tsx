"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard, Building2, Settings, FileText, LogOut,
  ChevronLeft, ChevronRight, Shield, Users, Activity,
  AlertTriangle, ChevronDown, UserCog, Link2, Sun, Moon, LayoutGrid, Map,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useSuperAdminStore } from "@/store/superAdminStore";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { superAdminApi } from "@/lib/api";
import Cookies from "js-cookie";

const CHANNELS_SUBITEMS = [
  { label: "Channel Dashboard",  href: "/superadmin/channels", view: "dashboard", icon: LayoutGrid },
  { label: "Property Dashboard", href: "/superadmin/channels", view: "mapping",   icon: Map },
];

const navItems = [
  { label: "Dashboard",   href: "/superadmin/dashboard",  icon: LayoutDashboard },
  { label: "Tenants",     href: "/superadmin/tenants",    icon: Building2 },
  { label: "Users",       href: "/superadmin/users",      icon: Users },
  { label: "Admins",      href: "/superadmin/admins",     icon: UserCog },
  { label: "Channels",    href: null,                     icon: Link2, children: CHANNELS_SUBITEMS },
  { label: "Audit Logs",  href: "/superadmin/audit",      icon: FileText },
  { label: "Settings",    href: "/superadmin/settings",   icon: Settings },
];

function SuperAdminSidebar({ collapsed, setCollapsed }: { collapsed: boolean; setCollapsed: (v: boolean) => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { superAdmin, logout } = useSuperAdminStore();
  const [channelsOpen, setChannelsOpen] = useState(() => pathname.startsWith("/superadmin/channels"));

  const handleLogout = async () => {
    try { await superAdminApi.logout(); } catch {}
    logout();
    toast.success("Logged out");
    router.push("/superadmin/login");
  };

  return (
    <motion.aside
      animate={{ width: collapsed ? 64 : 256 }}
      transition={{ duration: 0.2 }}
      className="hidden lg:flex flex-col h-screen bg-slate-50 dark:bg-slate-900 border-r border-slate-100 dark:border-slate-700 relative flex-shrink-0"
    >
      {/* Logo */}
      <div className={cn("flex items-center gap-3 px-4 py-5 border-b border-slate-100 dark:border-slate-700", collapsed && "justify-center px-3")}>
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-red-500 to-orange-600 flex items-center justify-center flex-shrink-0">
          <Shield className="w-4 h-4 text-white" />
        </div>
        <AnimatePresence>
          {!collapsed && (
            <motion.div initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }} className="overflow-hidden">
              <p className="text-sm font-bold text-slate-900 dark:text-white whitespace-nowrap">Super Admin</p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">Platform Control</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Warning Banner */}
      <AnimatePresence>
        {!collapsed && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="mx-3 mt-3 px-3 py-2 rounded-lg bg-red-100 dark:bg-red-900/30 border border-red-300 dark:border-red-700/50">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-3 h-3 text-red-700 dark:text-red-400 flex-shrink-0" />
              <p className="text-[10px] text-red-700 dark:text-red-400 font-medium">Restricted Admin Area</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const hasChildren = "children" in item && !!item.children;
          const childActiveSelf = hasChildren && pathname.startsWith("/superadmin/channels");
          const isActive = item.href
            ? (pathname === item.href || pathname.startsWith(item.href + "/"))
            : childActiveSelf;

          const rowClassName = cn(
            "flex-1 flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 min-w-0",
            isActive ? "bg-red-600/20 text-red-700 dark:text-red-400 border border-red-600/30"
                     : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800",
            collapsed && "justify-center px-2"
          );

          const rowContent = (
            <>
              <Icon className="w-4 h-4 flex-shrink-0" />
              <AnimatePresence>
                {!collapsed && (
                  <motion.span initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }} className="overflow-hidden whitespace-nowrap">
                    {item.label}
                  </motion.span>
                )}
              </AnimatePresence>
            </>
          );

          return (
            <div key={item.label}>
              <div className="flex items-center gap-0.5">
                {item.href ? (
                  <Link href={item.href} className={rowClassName} title={collapsed ? item.label : undefined}>
                    {rowContent}
                  </Link>
                ) : (
                  <button onClick={() => hasChildren && setChannelsOpen((o) => !o)} className={rowClassName} title={collapsed ? item.label : undefined}>
                    {rowContent}
                  </button>
                )}

                {hasChildren && !collapsed && (
                  <button
                    onClick={() => setChannelsOpen((o) => !o)}
                    className="flex-shrink-0 p-2 rounded-lg text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 transition-colors"
                    title={channelsOpen ? "Collapse" : "Expand"}
                  >
                    <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", channelsOpen && "rotate-180")} />
                  </button>
                )}
              </div>

              {hasChildren && (
                <AnimatePresence>
                  {channelsOpen && !collapsed && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="pl-6 mt-0.5 space-y-0.5 border-l border-slate-200 dark:border-slate-700 ml-5">
                        {(item.children as typeof CHANNELS_SUBITEMS).map((child) => {
                          const ChildIcon = child.icon;
                          const currentView = searchParams.get("view") || "dashboard";
                          const childActive = pathname === child.href && currentView === child.view;
                          return (
                            <Link
                              key={child.label}
                              href={`${child.href}?view=${child.view}`}
                              className={cn(
                                "flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors",
                                childActive
                                  ? "text-red-700 dark:text-red-400 bg-red-600/10"
                                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800"
                              )}
                            >
                              <ChildIcon className="w-3.5 h-3.5 flex-shrink-0" />
                              <span className="truncate">{child.label}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              )}
            </div>
          );
        })}
      </nav>

      {/* User */}
      <div className="border-t border-slate-100 dark:border-slate-700 p-3">
        <div className={cn("flex items-center gap-3 px-2 py-2", collapsed && "justify-center")}>
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-red-500 to-orange-600 flex items-center justify-center flex-shrink-0 text-white text-xs font-bold">
            {superAdmin?.name?.charAt(0)?.toUpperCase() || "SA"}
          </div>
          <AnimatePresence>
            {!collapsed && (
              <motion.div initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }} className="flex-1 overflow-hidden min-w-0">
                <p className="text-xs font-medium text-slate-900 dark:text-white truncate">{superAdmin?.name || "Super Admin"}</p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{superAdmin?.email}</p>
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {!collapsed && (
              <motion.button initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                onClick={handleLogout}
                className="flex-shrink-0 p-1.5 rounded-md hover:bg-red-500/10 hover:text-red-400 text-slate-400 dark:text-slate-500 transition-colors"
                title="Logout"
              >
                <LogOut className="w-3.5 h-3.5" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Collapse Toggle */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="absolute -right-3 top-6 w-6 h-6 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-full flex items-center justify-center shadow-sm z-10 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
      >
        {collapsed
          ? <ChevronRight className="w-3 h-3 text-slate-500 dark:text-slate-400" />
          : <ChevronLeft  className="w-3 h-3 text-slate-500 dark:text-slate-400" />
        }
      </button>
    </motion.aside>
  );
}

export default function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  const pathname  = usePathname();
  const router    = useRouter();
  const { theme, setTheme } = useTheme();
  const { isAuthenticated, logout } = useSuperAdminStore();
  const [collapsed, setCollapsed] = useState(false);

  const isLoginPage = pathname === "/superadmin/login" || pathname === "/superadmin";

  useEffect(() => {
    if (isLoginPage) return;
    // The auth cookie is session-scoped (cleared when the browser closes),
    // but `isAuthenticated` is persisted to localStorage, which outlives the
    // cookie. The cookie is the source of truth for the redirect decision —
    // `isAuthenticated` can briefly read as false on mount while zustand's
    // persist middleware is still rehydrating from localStorage, so redirecting
    // on that alone causes a false logout on every page refresh.
    const token = Cookies.get("sa_token");
    if (!token) {
      if (isAuthenticated) logout();
      router.replace("/superadmin/login");
    }
  }, [isAuthenticated, isLoginPage, logout, router]);

  if (isLoginPage) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
        {children}
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return (
    <div className="flex h-screen bg-slate-100 dark:bg-slate-950 overflow-hidden">
      <SuperAdminSidebar collapsed={collapsed} setCollapsed={setCollapsed} />
      <main className="flex-1 overflow-y-auto">
        {/* Top bar */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-3 bg-slate-50/80 dark:bg-slate-900/80 backdrop-blur border-b border-slate-100 dark:border-slate-700">
          <div className="flex items-center gap-2 text-sm">
            <Shield className="w-4 h-4 text-red-500 dark:text-red-400" />
            <span className="text-slate-500 dark:text-slate-400">Super Admin Panel</span>
            <ChevronRight className="w-3 h-3 text-slate-400 dark:text-slate-600" />
            <span className="text-slate-900 dark:text-white font-medium capitalize">{pathname.split("/").pop() || "dashboard"}</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
              <Activity className="w-3 h-3 text-green-500 dark:text-green-400" />
              <span>Platform Active</span>
            </div>
            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="relative p-2 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors text-slate-500 dark:text-slate-400"
              title="Toggle theme"
            >
              <Sun className="w-4 h-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
              <Moon className="absolute inset-0 m-2 w-4 h-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
              <span className="sr-only">Toggle theme</span>
            </button>
          </div>
        </div>
        <div className="p-6">
          {children}
        </div>
      </main>
    </div>
  );
}
