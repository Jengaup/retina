import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegistration } from "@/components/sw-register";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "RetinaRural PR", template: "%s · RetinaRural PR" },
  description: "MVP para coordinar cernimientos de retinopatía diabética asistidos por IA en Puerto Rico.",
  applicationName: "RetinaRural PR",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "RetinaRural", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b5c8c",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body className="min-h-dvh antialiased">
        <a href="#contenido" className="skip-link">
          Saltar al contenido
        </a>
        {children}
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
