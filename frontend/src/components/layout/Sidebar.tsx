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
  ChevronDown,
  Globe2,
  FileText,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { brandingApi, channelsApi } from "@/lib/api";

interface Branding { appName: string; logoUrl: string; faviconUrl: string; primaryColor: string; }

interface ChannelStatus { google: boolean; booking: boolean; expedia: boolean; agoda: boolean; tripadvisor: boolean; airbnb: boolean; }

// Fixed order: Dashboard, Channels, Automation, Analytics, Settings.
// `channelKey` maps to /api/channels/status — a channel the Super Admin has
// deactivated for this tenant is filtered out below, not just greyed out.
const CHANNEL_ITEMS = [
  { label: "Google",       href: "/reviews",         icon: Star,    channelKey: "google" as const },
  { label: "Booking.com",  href: "/ota/booking",     icon: Globe2,  channelKey: "booking" as const },
  { label: "Expedia",      href: "/ota/expedia",     icon: Globe2,  channelKey: "expedia" as const },
  { label: "Agoda",        href: "/ota/agoda",       icon: Globe2,  channelKey: "agoda" as const },
  { label: "TripAdvisor",  href: "/ota/tripadvisor", icon: Globe2,  channelKey: "tripadvisor" as const },
  { label: "Airbnb",       href: "/ota/airbnb",      icon: Globe2,  channelKey: "airbnb" as const },
  { label: "GoIbibo",      comingSoon: true,          icon: Globe2 },
];

const navItems = [
  {
    group: "Main",
    items: [
      { label: "Dashboard",  href: "/dashboard",  icon: LayoutDashboard },
      { label: "Channels",   href: null,          icon: Globe2, children: CHANNEL_ITEMS },
      { label: "Automation", href: "/automation", icon: Bot },
      { label: "Analytics",  href: "/analytics",  icon: BarChart3 },
      { label: "Reports",    href: "/reports",    icon: FileText },
      { label: "Settings",   href: "/settings",   icon: Settings },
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
  const [channelsOpen, setChannelsOpen] = useState(
    () => CHANNEL_ITEMS.some(c => "href" in c && c.href && (pathname === c.href || pathname.startsWith(c.href + "/")))
  );

  const { data: channelStatus } = useQuery({
    queryKey: ["channel-status"],
    queryFn: async () => (await channelsApi.getStatus()).data.data as ChannelStatus,
    staleTime: 60_000,
  });

  // A channel with no status yet (still loading) stays hidden rather than
  // flashing on then off — fail closed, matching "hidden until confirmed
  // active" rather than "visible until confirmed disabled".
  const visibleChannelItems = CHANNEL_ITEMS.filter((c) => {
    if (!("channelKey" in c) || !c.channelKey) return true; // comingSoon stub, always shown
    return channelStatus?.[c.channelKey] === true;
  });

  const navItemsForRender = navItems.map((group) => ({
    ...group,
    items: group.items.map((item) =>
      item.label === "Channels" ? { ...item, children: visibleChannelItems } : item
    ),
  }));

  const { data: branding } = useQuery({
    queryKey: ["branding"],
    queryFn: async () => (await brandingApi.get()).data.data as Branding,
    staleTime: 5 * 60_000,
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
        {branding?.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={branding.logoUrl} alt={branding.appName} className="w-8 h-8 rounded-lg object-cover flex-shrink-0" />
        ) : (
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center flex-shrink-0">
            <Star className="w-4 h-4 text-white fill-white" />
          </div>
        )}
        <AnimatePresence>
          {!collapsed && (
            <motion.div
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: "auto" }}
              exit={{ opacity: 0, width: 0 }}
              className="overflow-hidden"
            >
              <span className="text-sm font-bold text-sidebar-foreground whitespace-nowrap">
                {branding?.appName || "eGlobe Reviews"}
              </span>
              <div className="text-[10px] text-sidebar-foreground/50 font-medium uppercase tracking-wider whitespace-nowrap">
                Management System
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 scrollbar-thin space-y-6">
        {navItemsForRender.map((group) => (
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
                const hasChildren = "children" in item && !!item.children;
                const childActiveSelf = hasChildren && (item.children as typeof CHANNEL_ITEMS).some(
                  c => "href" in c && c.href && (pathname === c.href || pathname.startsWith(c.href + "/"))
                );
                const isActive = item.href
                  ? (pathname === item.href || pathname.startsWith(item.href + "/"))
                  : childActiveSelf;

                const rowClassName = cn(
                  "flex-1 flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 group relative min-w-0",
                  isActive
                    ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm"
                    : "text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent/50",
                  collapsed && "justify-center px-2"
                );

                const rowContent = (
                  <>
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
                  </>
                );

                return (
                  <div key={item.label}>
                    <div className="flex items-center gap-0.5">
                      {item.href ? (
                        <Link href={item.href} onClick={onMobileClose} className={rowClassName} title={collapsed ? item.label : undefined}>
                          {rowContent}
                        </Link>
                      ) : (
                        <button
                          onClick={() => hasChildren && setChannelsOpen(o => !o)}
                          className={rowClassName}
                          title={collapsed ? item.label : undefined}
                        >
                          {rowContent}
                        </button>
                      )}

                      {hasChildren && !collapsed && (
                        <button
                          onClick={() => setChannelsOpen(o => !o)}
                          className="flex-shrink-0 p-2 rounded-lg text-sidebar-foreground/40 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 transition-colors"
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
                            <div className="pl-6 mt-0.5 space-y-0.5 border-l border-sidebar-border ml-5">
                              {(item.children as typeof CHANNEL_ITEMS).map((child) => {
                                const ChildIcon = child.icon;
                                const childActive = "href" in child && !!child.href &&
                                  (pathname === child.href || pathname.startsWith(child.href + "/"));
                                const comingSoon = "comingSoon" in child && child.comingSoon;

                                if (comingSoon) {
                                  return (
                                    <div
                                      key={child.label}
                                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-sidebar-foreground/30 cursor-default"
                                      title="Coming soon"
                                    >
                                      <ChildIcon className="w-3.5 h-3.5 flex-shrink-0" />
                                      <span className="truncate">{child.label}</span>
                                      <span className="ml-auto text-[9px] uppercase tracking-wide">Soon</span>
                                    </div>
                                  );
                                }

                                return (
                                  <Link
                                    key={child.label}
                                    href={(child as { href: string }).href}
                                    onClick={onMobileClose}
                                    className={cn(
                                      "flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors",
                                      childActive
                                        ? "text-sidebar-accent-foreground bg-sidebar-accent/70"
                                        : "text-sidebar-foreground/55 hover:text-sidebar-foreground hover:bg-sidebar-accent/40"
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
