"use client";

import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bell, Search, Sun, Moon, RefreshCw, Menu,
  Check, Trash2, Star, MessageSquare, AlertCircle, X,
  Building2, ChevronDown, CheckCircle2,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useState, useRef, useEffect } from "react";
import { toast } from "sonner";
import { googleApi, notificationsApi, propertiesApi } from "@/lib/api";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { formatRelativeTime, cn } from "@/lib/utils";

interface Property { id: string; name: string; propertyType: string; city: string; country: string; }

const routeLabels: Record<string, { title: string; description: string }> = {
  "/dashboard":   { title: "Dashboard",  description: "Overview of your review performance" },
  "/reviews":     { title: "Reviews",    description: "Manage and respond to all reviews" },
  "/analytics":   { title: "Analytics",  description: "Deep insights into your review data" },
  "/automation":  { title: "Automation", description: "AI reply approval queue and automation rules" },
  "/settings":    { title: "Settings",   description: "Configure your account and integrations" },
};

interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  reviewId?: string;
}

function NotificationIcon({ type }: { type: string }) {
  if (type === "NEW_REVIEW")    return <Star className="w-3.5 h-3.5 text-amber-500" />;
  if (type === "REPLY_POSTED")  return <MessageSquare className="w-3.5 h-3.5 text-green-500" />;
  return <AlertCircle className="w-3.5 h-3.5 text-blue-500" />;
}

interface NavbarProps {
  onMobileMenuOpen: () => void;
}

export function Navbar({ onMobileMenuOpen }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const qc = useQueryClient();
  const [isSyncing, setIsSyncing]           = useState(false);
  const [searchFocused, setSearchFocused]   = useState(false);
  const [searchQuery, setSearchQuery]       = useState("");
  const [notifOpen, setNotifOpen]           = useState(false);
  const notifRef                            = useRef<HTMLDivElement>(null);
  const [propOpen, setPropOpen]             = useState(false);
  const propRef                             = useRef<HTMLDivElement>(null);

  const routeInfo = routeLabels[pathname] || { title: "eGlobe Reviews", description: "" };

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (propRef.current && !propRef.current.contains(e.target as Node)) {
        setPropOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const { data: propData } = useQuery({
    queryKey: ["properties"],
    queryFn: async () => {
      const r = await propertiesApi.getAll();
      return r.data.data as { properties: Property[]; activeId: string | null; businessName: string | null };
    },
    staleTime: 30_000,
  });
  const properties = propData?.properties ?? [];
  const activeProp = properties.find(p => p.id === propData?.activeId);
  // No Super-Admin-managed property set up yet — show the tenant's own
  // business/hotel name instead of hiding the indicator entirely.
  const displayName = activeProp?.name ?? propData?.businessName ?? null;

  const activatePropertyMutation = useMutation({
    mutationFn: (id: string) => propertiesApi.activate(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["properties"] });
      const name = properties.find(p => p.id === id)?.name ?? "Property";
      toast.success(`Switched to "${name}"`);
      setPropOpen(false);
    },
  });

  const { data: notifData } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => notificationsApi.getAll({ limit: 20 }).then(r => r.data.data),
    refetchInterval: 60_000,
  });

  const { data: countData } = useQuery({
    queryKey: ["notif-count"],
    queryFn: () => notificationsApi.getCount().then(r => r.data.data),
    refetchInterval: 30_000,
  });

  const notifications: Notification[] = (notifData as any)?.notifications ?? notifData ?? [];
  const unreadCount: number = (countData as any)?.count ?? 0;

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["notifications"] }); qc.invalidateQueries({ queryKey: ["notif-count"] }); },
  });

  const markAllMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["notifications"] }); qc.invalidateQueries({ queryKey: ["notif-count"] }); toast.success("All notifications marked as read"); },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["notifications"] }); qc.invalidateQueries({ queryKey: ["notif-count"] }); },
  });

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const res = await googleApi.syncReviews();
      const count = res.data?.data?.newReviews ?? 0;
      toast.success("Reviews synced!", {
        description: `${count} new review${count !== 1 ? "s" : ""} fetched from Google.`,
      });
      qc.invalidateQueries({ queryKey: ["reviews"] });
      qc.invalidateQueries({ queryKey: ["analytics-summary"] });
      qc.invalidateQueries({ queryKey: ["reviews-pending-ai"] });
    } catch (err: any) {
      const msg = err?.response?.data?.error ?? "Could not sync. Check your Google connection in Settings.";
      toast.error("Sync failed", { description: msg });
    } finally {
      setTimeout(() => setIsSyncing(false), 1500);
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b border-border">
      <div className="flex items-center justify-between h-16 px-4 lg:px-6">

        {/* Left: Mobile menu + Breadcrumb */}
        <div className="flex items-center gap-3">
          <button onClick={onMobileMenuOpen} className="lg:hidden p-2 rounded-lg hover:bg-accent transition-colors">
            <Menu className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-base font-semibold text-foreground leading-none">{routeInfo.title}</h1>
            {routeInfo.description && (
              <p className="text-xs text-muted-foreground mt-0.5 hidden sm:block">{routeInfo.description}</p>
            )}
          </div>

          {/* Active property + switcher (falls back to the business/hotel name when no
              Super-Admin-managed property has been set up yet) */}
          {displayName && (
            <div ref={propRef} className="relative hidden sm:block pl-3 ml-1 border-l border-border">
              <button
                onClick={() => properties.length > 1 && setPropOpen(o => !o)}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition-colors",
                  properties.length > 1 ? "hover:bg-accent cursor-pointer" : "cursor-default"
                )}
                title={activeProp ? undefined : "Set up as a property in Settings via your Super Admin"}
              >
                <Building2 className="w-3.5 h-3.5 text-violet-500 flex-shrink-0" />
                <span className="text-xs font-medium text-foreground max-w-[140px] truncate">{displayName}</span>
                {properties.length > 1 && (
                  <ChevronDown className={cn("w-3 h-3 text-muted-foreground transition-transform", propOpen && "rotate-180")} />
                )}
              </button>

              <AnimatePresence>
                {propOpen && properties.length > 1 && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: -4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -4 }}
                    transition={{ duration: 0.15 }}
                    className="absolute left-0 top-full mt-2 w-64 bg-popover border border-border rounded-xl shadow-2xl overflow-hidden z-50"
                  >
                    <div className="max-h-64 overflow-y-auto py-1">
                      {properties.map(p => (
                        <button
                          key={p.id}
                          onClick={() => p.id !== activeProp?.id && activatePropertyMutation.mutate(p.id)}
                          className={cn(
                            "w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-accent transition-colors",
                            p.id === activeProp?.id && "bg-violet-50 dark:bg-violet-900/20"
                          )}
                        >
                          <Building2 className={cn("w-3.5 h-3.5 flex-shrink-0", p.id === activeProp?.id ? "text-violet-500" : "text-muted-foreground")} />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-foreground truncate">{p.name}</p>
                            {(p.city || p.country) && (
                              <p className="text-[10px] text-muted-foreground truncate">{[p.city, p.country].filter(Boolean).join(", ")}</p>
                            )}
                          </div>
                          {p.id === activeProp?.id && <CheckCircle2 className="w-3.5 h-3.5 text-violet-500 flex-shrink-0" />}
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1">

          {/* Search */}
          <div className={`relative hidden md:flex items-center transition-all duration-200 mr-1 ${searchFocused ? "w-64" : "w-44"}`}>
            <Search className="absolute left-3 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              placeholder="Search reviews..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onKeyDown={e => {
                if (e.key === "Enter" && searchQuery.trim()) {
                  router.push(`/reviews?search=${encodeURIComponent(searchQuery.trim())}`);
                  setSearchQuery("");
                  setSearchFocused(false);
                }
              }}
              className="w-full pl-9 pr-4 py-2 text-sm bg-muted/50 border border-border rounded-lg focus:outline-none focus:ring-1 focus:ring-ring focus:bg-background transition-all placeholder:text-muted-foreground/60"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery("")} className="absolute right-3 text-muted-foreground hover:text-foreground">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Sync */}
          <motion.button
            onClick={handleSync}
            whileTap={{ scale: 0.95 }}
            className="p-2 rounded-lg hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
            title="Sync reviews"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
          </motion.button>

          {/* Theme toggle */}
          <button
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="p-2 rounded-lg hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
            title="Toggle theme"
          >
            <Sun className="w-4 h-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
            <Moon className="absolute w-4 h-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
            <span className="sr-only">Toggle theme</span>
          </button>

          {/* Notifications bell + dropdown */}
          <div className="relative" ref={notifRef}>
            <button
              onClick={() => setNotifOpen(o => !o)}
              className="relative p-2 rounded-lg hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 bg-blue-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center px-0.5 ring-2 ring-background">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            <AnimatePresence>
              {notifOpen && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-full mt-2 w-96 max-w-[calc(100vw-1rem)] bg-card border border-border rounded-2xl shadow-2xl overflow-hidden z-50"
                >
                  {/* Header */}
                  <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/30">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-foreground" />
                      <span className="text-sm font-semibold text-foreground">Notifications</span>
                      {unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-500 text-white rounded-full">{unreadCount}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {unreadCount > 0 && (
                        <button
                          onClick={() => markAllMutation.mutate()}
                          className="text-xs text-blue-500 hover:text-blue-600 font-medium px-2 py-1 rounded hover:bg-blue-50 dark:hover:bg-blue-900/20 transition"
                        >
                          Mark all read
                        </button>
                      )}
                      <button onClick={() => setNotifOpen(false)} className="p-1 rounded hover:bg-muted transition">
                        <X className="w-3.5 h-3.5 text-muted-foreground" />
                      </button>
                    </div>
                  </div>

                  {/* List */}
                  <div className="max-h-[420px] overflow-y-auto divide-y divide-border">
                    {notifications.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-12 gap-2 text-center">
                        <Bell className="w-8 h-8 text-muted-foreground opacity-30" />
                        <p className="text-sm text-muted-foreground">No notifications yet</p>
                        <p className="text-xs text-muted-foreground/60">You'll see new reviews and replies here</p>
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`flex gap-3 px-4 py-3 hover:bg-muted/40 transition-colors ${!n.isRead ? "bg-blue-50/50 dark:bg-blue-900/5" : ""}`}
                        >
                          {/* Icon */}
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
                            !n.isRead ? "bg-blue-100 dark:bg-blue-900/30" : "bg-muted"
                          }`}>
                            <NotificationIcon type={n.type} />
                          </div>

                          {/* Content */}
                          <div className="flex-1 min-w-0" onClick={() => !n.isRead && markReadMutation.mutate(n.id)}>
                            <p className={`text-sm leading-snug ${!n.isRead ? "font-semibold text-foreground" : "text-foreground/80"}`}>
                              {n.title}
                            </p>
                            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.message}</p>
                            <p className="text-[10px] text-muted-foreground/60 mt-1">{formatRelativeTime(n.createdAt)}</p>
                          </div>

                          {/* Actions */}
                          <div className="flex flex-col gap-1 flex-shrink-0">
                            {!n.isRead && (
                              <button
                                onClick={() => markReadMutation.mutate(n.id)}
                                className="p-1 rounded hover:bg-green-100 dark:hover:bg-green-900/20 text-green-500 transition"
                                title="Mark as read"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              onClick={() => deleteMutation.mutate(n.id)}
                              className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/20 text-muted-foreground hover:text-red-500 transition"
                              title="Delete"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

        </div>
      </div>
    </header>
  );
}
