"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import GlobalSearch from "./GlobalSearch";

const NAV_LINKS = [
  { href: "/",          label: "Home"      },
  { href: "/jobs",      label: "Jobs"      },
  { href: "/products",  label: "Products"  },
  { href: "/loans",     label: "Loans"     },
  { href: "/new",       label: "+ New Job" },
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
    <nav
      style={{
        position: "sticky",
        top: 0,
        zIndex: 200,
        display: "flex",
        alignItems: "center",
        gap: 12,
        width: "100%",
        minHeight: 72,
        padding: "12px 24px",
        background: "rgba(255,255,255,0.82)",
        borderBottom: "1px solid rgba(148, 163, 184, 0.22)",
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",
        boxShadow: "0 8px 24px rgba(15, 23, 42, 0.04)",
      }}
    >
      <Link href="/" style={{ textDecoration: "none", marginRight: 8 }}>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            minHeight: 38,
            padding: "8px 14px",
            borderRadius: 12,
            background: "linear-gradient(135deg, #eff6ff, #dbeafe)",
            border: "1px solid rgba(37, 99, 235, 0.18)",
            color: "#1d4ed8",
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: 0.7,
            boxShadow: "0 8px 18px rgba(37, 99, 235, 0.08)",
          }}
        >
          FLOORMANAGER
        </span>
      </Link>

      <div style={{ marginLeft: "auto", marginRight: 16 }}>
        <GlobalSearch />
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        {NAV_LINKS.map(({ href, label }) => {
          const active = pathname === href || (href !== "/" && pathname.startsWith(href));
          return (
            <Link
              key={href}
              href={href}
              style={{
                textDecoration: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                minHeight: 36,
                padding: "0 14px",
                borderRadius: 10,
                fontSize: 13,
                fontWeight: active ? 700 : 500,
                color: active ? "#1d4ed8" : "#4b5563",
                background: active ? "rgba(37, 99, 235, 0.08)" : "transparent",
                border: active ? "1px solid rgba(37, 99, 235, 0.12)" : "1px solid transparent",
                transition: "all 0.15s ease",
              }}
            >
              {label}
            </Link>
          );
        })}
      </div>

      <button
        onClick={logout}
        style={{
          marginLeft: 8,
          background: "#fff",
          border: "1px solid #e5e7eb",
          borderRadius: 10,
          padding: "8px 12px",
          fontSize: 12,
          fontWeight: 600,
          color: "#4b5563",
          boxShadow: "0 2px 8px rgba(15, 23, 42, 0.03)",
          transition: "all 0.15s ease",
        }}
        onMouseEnter={e => {
          (e.currentTarget as HTMLButtonElement).style.color = "#dc2626";
          (e.currentTarget as HTMLButtonElement).style.borderColor = "#fecaca";
          (e.currentTarget as HTMLButtonElement).style.background = "#fff5f5";
        }}
        onMouseLeave={e => {
          (e.currentTarget as HTMLButtonElement).style.color = "#4b5563";
          (e.currentTarget as HTMLButtonElement).style.borderColor = "#e5e7eb";
          (e.currentTarget as HTMLButtonElement).style.background = "#fff";
        }}
      >
        Sign out
      </button>
    </nav>
  );
}
