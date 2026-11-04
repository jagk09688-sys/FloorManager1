import type { Metadata } from "next";
import "./globals.css";
import NavBar from "@/components/NavBar";

export const metadata: Metadata = {
  title: {
    default: "FloorManager",
    template: "%s | FloorManager",
  },
  description: "Floor management system - Flooring Junction",
  applicationName: "FloorManager",
  keywords: ["flooring", "jobs", "products", "loans", "floor manager"],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="app-shell">
        <NavBar />
        <main className="app-main">{children}</main>
      </body>
    </html>
  );
}
