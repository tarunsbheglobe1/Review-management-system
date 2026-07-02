"use client";

import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { MonitorPlay, Loader2, AlertTriangle, Copy } from "lucide-react";
import { bookingComApi, propertiesApi } from "@/lib/api";

interface Property { id: string; name: string; }

export default function BookingWidgetPage() {
  const [hotelId, setHotelId] = useState("");

  const { data: propData } = useQuery({
    queryKey: ["properties"],
    queryFn: () => propertiesApi.getAll().then((r) => r.data.data as { properties: Property[]; activeId: string | null }),
  });
  const properties = propData?.properties ?? [];

  useEffect(() => {
    if (!hotelId && propData?.activeId) setHotelId(propData.activeId);
    else if (!hotelId && properties.length > 0) setHotelId(properties[0].id);
  }, [propData, properties, hotelId]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["booking-iframe", hotelId],
    queryFn: () => bookingComApi.getIframe(hotelId).then((r) => r.data.data as { iframeUrl: string }),
    enabled: !!hotelId,
    retry: false,
  });

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><MonitorPlay className="w-6 h-6 text-blue-600" /> Booking.com Review Widget</h1>
        <p className="text-sm text-muted-foreground mt-1">Official Booking.com Review Iframe — embeddable on your own website. The link expires after 3 hours; reload this page to get a fresh one.</p>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
        <div>
          <label className="text-xs font-medium text-muted-foreground block mb-1.5">Hotel / Property</label>
          <select value={hotelId} onChange={(e) => setHotelId(e.target.value)} className="w-full px-3 py-2.5 text-sm rounded-xl border border-border bg-background">
            {properties.length === 0 && <option value="">No properties yet</option>}
            {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>

        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading widget…
          </div>
        )}

        {isError && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-400">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            {(error as any)?.response?.data?.error || "Failed to load the Booking.com review widget. Make sure this hotel's Booking.com connection is configured and enabled."}
          </div>
        )}

        {data?.iframeUrl && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <input readOnly value={data.iframeUrl} className="flex-1 px-3 py-2 text-xs rounded-xl border border-border bg-muted font-mono" />
              <button
                onClick={() => { navigator.clipboard.writeText(data.iframeUrl); toast.success("Iframe URL copied"); }}
                className="p-2 rounded-xl border border-border hover:bg-muted transition"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-2xl border border-border overflow-hidden bg-muted/20">
              <iframe src={data.iframeUrl} title="Booking.com Reviews" className="w-full h-[600px] border-0" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
