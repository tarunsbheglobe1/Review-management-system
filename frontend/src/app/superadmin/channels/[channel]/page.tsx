"use client";

import { useParams, useSearchParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowLeft, ChevronRight, ChevronDown } from "lucide-react";
import { superAdminApi } from "@/lib/api";
import { CHANNELS, channelByKey } from "@/lib/channelRegistry";
import { ChannelPropertyTable } from "@/components/channels/ChannelPropertyTable";

interface Tenant { id: string; name: string; }

export default function ChannelDetailPage() {
  const { channel: channelKey } = useParams<{ channel: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  // Still honors a deep link like ?tenantId=... from the Property Dashboard's
  // "Manage" links, just with no on-page control to change it anymore.
  const tenantId = searchParams.get("tenantId") ?? "";

  const channel = channelByKey(channelKey);

  const handleSwitchChannel = (nextKey: string) => {
    const qs = tenantId ? `?tenantId=${tenantId}` : "";
    router.push(`/superadmin/channels/${nextKey}${qs}`);
  };

  const { data: tenantsData } = useQuery({
    queryKey: ["sa-channels-tenants"],
    queryFn: () => superAdminApi.getTenants({ limit: 500 }).then((r) => r.data.data.tenants as Tenant[]),
  });
  const tenants = tenantsData ?? [];

  if (!channel) {
    return (
      <div className="space-y-4">
        <Link href="/superadmin/channels" className="inline-flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white">
          <ArrowLeft className="w-4 h-4" /> Back to Channels
        </Link>
        <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-10 text-center text-sm text-slate-400 dark:text-slate-500">
          Unknown channel &ldquo;{channelKey}&rdquo;.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500 mb-1.5">
          <Link href="/superadmin/channels" className="hover:text-slate-600 dark:hover:text-slate-300">Super Admin</Link>
          <ChevronRight className="w-3 h-3" />
          <Link href="/superadmin/channels" className="hover:text-slate-600 dark:hover:text-slate-300">Channels</Link>
          <ChevronRight className="w-3 h-3" />
          <span className="text-slate-600 dark:text-slate-300">{channel.label}</span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Link href="/superadmin/channels" className="p-1.5 -ml-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition" title="Back to Channels">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span>{channel.logo}</span> {channel.label} Properties
          </h1>
          <div className="relative">
            <select
              value={channel.key}
              onChange={(e) => handleSwitchChannel(e.target.value)}
              className="appearance-none pl-3 pr-8 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
              title="Switch channel"
            >
              {CHANNELS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.logo} {c.label}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400" />
          </div>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Every property connected to {channel.label} across all tenants. Use Add Property to connect a new one for any tenant.</p>
      </div>

      <ChannelPropertyTable channel={channel} tenantId={tenantId || null} tenants={tenants} />
    </div>
  );
}
