import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./light-mode-surfaces.css";
import "./header-color-normalization.css";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";
import { ThemeProvider } from "next-themes";
import { LOCAL_SAVING_GUARD } from "@/lib/local-saving";
import { jsonLd, siteUrl } from "@/lib/seo";
import { Providers } from "@/components/providers";

// The public address is only known at run time, so pages render per request.
export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0f" },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  return { ...baseMetadata, metadataBase: new URL(siteUrl()) };
}

const baseMetadata: Metadata = {
  title: "BNDR LLC — ResourceCite™ + QR Resets™",
  description:
    "ResourceCite™ by BNDR LLC: a free directory of legal, advocacy, housing, medical and practical support resources.",
  keywords: [
    "BNDR",
    "ResourceCite",
    "victim advocacy",
    "family court",
    "legal aid",
    "crime victim rights",
  ],
  authors: [{ name: "BNDR LLC" }],
  icons: {
    icon: [
      { url: "/bndr-logo.png", type: "image/png", sizes: "1024x1024" },
      { url: "/favicon.png", type: "image/png", sizes: "1024x1024" },
    ],
    apple: [{ url: "/bndr-logo.png", sizes: "1024x1024" }],
    shortcut: ["/bndr-logo.png"],
  },
  openGraph: {
    title: "BNDR LLC — ResourceCite™ + QR Resets™",
    description:
      "Find legal, advocacy, housing, medical, and practical support resources in one place.",
    siteName: "BNDR LLC",
    type: "website",
    images: ["/bndr-logo.png"],
  },
  twitter: {
    card: "summary",
    title: "BNDR LLC — ResourceCite™ + QR Resets™",
    description:
      "Find legal, advocacy, housing, medical, and practical support resources in one place.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOCAL_SAVING_GUARD }} />
      </head>
      <body className="antialiased bg-background text-foreground">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLd({
              "@context": "https://schema.org",
              "@graph": [
                { "@type": "Organization", name: "BNDR LLC", url: siteUrl(), logo: `${siteUrl()}/bndr-logo.png` },
                { "@type": "WebSite", name: "BNDR ResourceCite", url: siteUrl() },
              ],
            }),
          }}
        />
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          disableTransitionOnChange
        >
          <Providers>{children}</Providers>
        </ThemeProvider>
        <Toaster />
        <SonnerToaster position="bottom-right" richColors />
      </body>
    </html>
  );
}
