"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  Star,
  BarChart3,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Bot,
  Building2,
  ChevronDown,
  CheckCircle2,
  Plus,
  Globe2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { propertiesApi } from "@/lib/api";

interface Property { id: string; name: string; propertyType: string; city: string; country: string; }

const navItems = [
  {
    group: "Main",
    items: [
      { label: "Dashboard",   href: "/dashboard",   icon: LayoutDashboard },
      { label: "Reviews",     href: "/reviews",     icon: Star },
      { label: "Analytics",   href: "/analytics",   icon: BarChart3 },
      { label: "Automation",  href: "/automation",  icon: Bot },
      { label: "Properties",  href: "/properties",  icon: Building2 },
    ],
  },
  {
    group: "OTA",
    items: [
      { label: "Booking.com", href: "/ota/booking", icon: Globe2 },
    ],
  },
  {
    group: "Tools",
    items: [
      { label: "Settings", href: "/settings", icon: Settings },
    ],
  },
];

interface SidebarProps {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export function Sidebar({ mobileOpen, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const [collapsed, setCollapsed] = useState(false);
  const [propDropOpen, setPropDropOpen] = useState(false);
  const qc = useQueryClient();

  const { data: propData } = useQuery({
    queryKey: ["properties"],
    queryFn: async () => {
      const r = await propertiesApi.getAll();
      return r.data.data as { properties: Property[]; activeId: string | null };
    },
    staleTime: 30_000,
  });

  const properties = propData?.properties ?? [];
  const activeId = propData?.activeId ?? null;
  const activeProp = properties.find(p => p.id === activeId);

  const activateMutation = useMutation({
    mutationFn: (id: string) => propertiesApi.activate(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["properties"] });
      const name = properties.find(p => p.id === id)?.name ?? "Property";
      toast.success(`Switched to "${name}"`);
      setPropDropOpen(false);
    },
  });

  const handleLogout = () => {
    logout();
    toast.success("Logged out successfully");
    router.push("/login");
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className={cn(
        "flex items-center gap-3 px-4 py-5 border-b border-sidebar-border",
        collapsed && "justify-center px-3"
      )}>
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center flex-shrink-0">
          <Star className="w-4 h-4 text-white fill-white" />
        </div>
        <AnimatePresence>
          {!collapsed && (
            <motion.div
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: "auto" }}
              exit={{ opacity: 0, width: 0 }}
              className="overflow-hidden"
            >
              <span className="text-sm font-bold text-sidebar-foreground whitespace-nowrap">
                eGlobe Reviews
              </span>
              <div className="text-[10px] text-sidebar-foreground/50 font-medium uppercase tracking-wider whitespace-nowrap">
                Management System
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Property Switcher */}
      {properties.length > 0 && (
        <div className="px-3 py-2 border-b border-sidebar-border relative">
          <button
            onClick={() => !collapsed && setPropDropOpen(o => !o)}
            title={collapsed ? (activeProp?.name ?? "Properties") : undefined}
            className={cn(
              "w-full flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-sidebar-accent/50 transition-colors text-left",
              collapsed && "justify-center"
            )}
          >
            <div className="w-6 h-6 rounded-md bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center flex-shrink-0">
              <Building2 className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
            </div>
            <AnimatePresence>
              {!collapsed && (
                <motion.div
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: "auto" }}
                  exit={{ opacity: 0, width: 0 }}
                  className="flex-1 overflow-hidden flex items-center justify-between min-w-0"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-sidebar-foreground truncate">{activeProp?.name ?? "No property"}</p>
                    <p className="text-[10px] text-sidebar-foreground/40 truncate capitalize">{activeProp?.propertyType?.replace(/_/g, " ") ?? "Select a property"}</p>
                  </div>
                  <ChevronDown className={cn("w-3 h-3 text-sidebar-foreground/40 flex-shrink-0 ml-1 transition-transform", propDropOpen && "rotate-180")} />
                </motion.div>
              )}
            </AnimatePresence>
          </button>

          {/* Dropdown */}
          <AnimatePresence>
            {propDropOpen && !collapsed && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="absolute left-3 right-3 top-full mt-1 z-50 bg-popover border border-border rounded-xl shadow-xl overflow-hidden"
              >
                <div className="max-h-48 overflow-y-auto">
                  {properties.map(p => (
                    <button
                      key={p.id}
                      onClick={() => p.id !== activeId && activateMutation.mutate(p.id)}
                      className={cn(
                        "w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-accent transition-colors",
                        p.id === activeId && "bg-violet-50 dark:bg-violet-900/20"
                      )}
                    >
                      <Building2 className={cn("w-3.5 h-3.5 flex-shrink-0", p.id === activeId ? "text-violet-500" : "text-muted-foreground")} />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-foreground truncate">{p.name}</p>
                        {(p.city || p.country) && (
                          <p className="text-[10px] text-muted-foreground truncate">{[p.city, p.country].filter(Boolean).join(", ")}</p>
                        )}
                      </div>
                      {p.id === activeId && <CheckCircle2 className="w-3.5 h-3.5 text-violet-500 flex-shrink-0" />}
                    </button>
                  ))}
                </div>
                <div className="border-t border-border">
                  <Link
                    href="/properties"
                    onClick={() => { setPropDropOpen(false); onMobileClose?.(); }}
                    className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                  >
                    <Plus className="w-3 h-3" /> Manage properties
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 scrollbar-thin space-y-6">
        {navItems.map((group) => (
          <div key={group.group}>
            <AnimatePresence>
              {!collapsed && (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="text-[10px] font-semibold text-sidebar-foreground/40 uppercase tracking-widest px-2 mb-1.5"
                >
                  {group.group}
                </motion.p>
              )}
            </AnimatePresence>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onMobileClose}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 group relative",
                      isActive
                        ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm"
                        : "text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent/50",
                      collapsed && "justify-center px-2"
                    )}
                    title={collapsed ? item.label : undefined}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="active-nav"
                        className="absolute inset-0 rounded-lg bg-sidebar-accent"
                        style={{ zIndex: -1 }}
                        transition={{ type: "spring", stiffness: 400, damping: 30 }}
                      />
                    )}
                    <Icon className={cn(
                      "w-4 h-4 flex-shrink-0 transition-transform duration-150",
                      isActive ? "text-sidebar-primary" : "group-hover:scale-110"
                    )} />
                    <AnimatePresence>
                      {!collapsed && (
                        <motion.span
                          initial={{ opacity: 0, width: 0 }}
                          animate={{ opacity: 1, width: "auto" }}
                          exit={{ opacity: 0, width: 0 }}
                          className="overflow-hidden whitespace-nowrap"
                        >
                          {item.label}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* User Profile */}
      <div className={cn(
        "border-t border-sidebar-border p-3",
      )}>
        <div className={cn(
          "flex items-center gap-3 px-2 py-2 rounded-lg",
          collapsed && "justify-center"
        )}>
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center flex-shrink-0 text-white text-xs font-bold">
            {user?.name?.charAt(0)?.toUpperCase() || "A"}
          </div>
          <AnimatePresence>
            {!collapsed && (
              <motion.div
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                className="flex-1 overflow-hidden min-w-0"
              >
                <p className="text-sm font-medium text-sidebar-foreground truncate">
                  {user?.name || "Admin User"}
                </p>
                <p className="text-[11px] text-sidebar-foreground/50 truncate">
                  {user?.email || "admin@admin.com"}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {!collapsed && (
              <motion.button
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={handleLogout}
                className="flex-shrink-0 p-1.5 rounded-md hover:bg-red-500/10 hover:text-red-500 text-sidebar-foreground/40 transition-colors"
                title="Logout"
              >
                <LogOut className="w-3.5 h-3.5" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Collapse toggle */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="absolute -right-3 top-6 w-6 h-6 bg-background border border-border rounded-full flex items-center justify-center shadow-sm hover:shadow-md transition-shadow z-10"
      >
        {collapsed ? (
          <ChevronRight className="w-3 h-3 text-muted-foreground" />
        ) : (
          <ChevronLeft className="w-3 h-3 text-muted-foreground" />
        )}
      </button>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 64 : 240 }}
        transition={{ duration: 0.2, ease: "easeInOut" }}
        className="hidden lg:flex flex-col bg-sidebar border-r border-sidebar-border relative flex-shrink-0 h-screen sticky top-0"
      >
        <SidebarContent />
      </motion.aside>

      {/* Mobile Sidebar */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onMobileClose}
              className="fixed inset-0 bg-black/50 z-40 lg:hidden"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: "spring", stiffness: 400, damping: 40 }}
              className="fixed left-0 top-0 h-full w-[240px] bg-sidebar border-r border-sidebar-border z-50 lg:hidden"
            >
              <SidebarContent />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
