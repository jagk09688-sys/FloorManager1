import type { Metadata } from "next";
import "./globals.css";
import NavBar from "@/components/NavBar";
import AuthGuard from "@/components/AuthGuard";

export const metadata: Metadata = {
  title: "FloorManager",
  description: 'Floor management system - Flooring Junction',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthGuard />
        <NavBar />
        <main>{children}</main>
      </body>
    </html>
  );
}
