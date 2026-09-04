"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BriefcaseBusiness, Home, LogOut, Package, Plus, Search, WalletCards } from "lucide-react";
import GlobalSearch from "./GlobalSearch";

const NAV_LINKS = [
  { href: "/",          label: "Home",     icon: Home },
  { href: "/jobs",      label: "Jobs",     icon: BriefcaseBusiness },
  { href: "/products",  label: "Products", icon: Package },
  { href: "/loans",     label: "Loans",    icon: WalletCards },
];

function logout() {
  localStorage.removeItem("fm_token");
  document.cookie = "fm_token=; path=/; max-age=0";
  window.location.href = "/login";
}

export default function NavBar() {
  const pathname = usePathname();
  if (pathname === "/login") return null;

  return (
    <nav className="app-nav">
      {/* Logo */}
      <Link href="/" className="brand-mark">
        <span className="brand-icon">F</span>
        <span>FLOOR<span>MANAGER</span></span>
      </Link>

      {/* Global search */}
      <div className="nav-search">
        <GlobalSearch />
      </div>

      {/* Nav links */}
      <div className="nav-links">
      {NAV_LINKS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || (href !== "/" && pathname.startsWith(href));
        return (
          <Link
            key={href}
            href={href}
            className={`nav-link ${active ? "active" : ""}`}
          >
            <Icon size={15} strokeWidth={1.8} />
            {label}
          </Link>
        );
      })}
      </div>

      <Link href="/new" className="nav-new-job"><Plus size={15} /> New job</Link>

      {/* Logout */}
      <button
        onClick={logout}
        className="nav-logout"
        aria-label="Sign out"
      >
        <LogOut size={15} /> <span>Sign out</span>
      </button>
    </nav>
  );
}
