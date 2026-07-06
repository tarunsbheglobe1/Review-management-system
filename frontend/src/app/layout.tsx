import type { Metadata } from "next";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { Toaster } from "sonner";
import "./globals.css";

interface Branding { appName: string; logoUrl: string; faviconUrl: string; primaryColor: string; }

const BRANDING_DEFAULTS: Branding = { appName: "eGlobe Reviews", logoUrl: "", faviconUrl: "", primaryColor: "#7C3AED" };

async function getBranding(): Promise<Branding> {
  try {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";
    // Must fail fast: this runs during build-time static generation too, and an
    // unreachable API host (e.g. DNS not live yet during a domain migration)
    // must not hang page generation for the default fetch timeout.
    const res = await fetch(`${apiUrl}/branding`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) return BRANDING_DEFAULTS;
    const json = await res.json();
    return { ...BRANDING_DEFAULTS, ...json.data };
  } catch {
    return BRANDING_DEFAULTS;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const branding = await getBranding();
  return {
    title: {
      default: branding.appName,
      template: `%s | ${branding.appName}`,
    },
    description:
      "Enterprise-grade Google Review Management System. Monitor, analyze, and respond to customer reviews with AI-powered insights.",
    keywords: ["review management", "google reviews", "reputation management", "AI replies"],
    icons: branding.faviconUrl ? { icon: branding.faviconUrl } : undefined,
  };
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <QueryProvider>
            {children}
            <Toaster
              position="top-right"
              richColors
              expand={false}
              duration={4000}
              toastOptions={{
                style: {
                  background: "hsl(var(--card))",
                  color: "hsl(var(--card-foreground))",
                  border: "1px solid hsl(var(--border))",
                },
              }}
            />
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
