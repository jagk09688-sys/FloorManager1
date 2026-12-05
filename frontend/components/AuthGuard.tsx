"use client";

// Runs once in the browser, before any page code fetches data.
// If the API answers 401 (login expired, or the server's secret changed),
// clear the stale login and send the user to the login page instead of
// leaving them on a page full of errors.
if (typeof window !== "undefined" && !(window as unknown as { __fmAuthGuard?: boolean }).__fmAuthGuard) {
  (window as unknown as { __fmAuthGuard?: boolean }).__fmAuthGuard = true;
  const API = process.env.NEXT_PUBLIC_API_URL || "/api";
  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await originalFetch(input, init);
    if (res.status === 401) {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const isApi = url.startsWith(API) || url.includes("/api/");
      const isLogin = url.includes("/auth/login");
      if (isApi && !isLogin && window.location.pathname !== "/login") {
        try { localStorage.removeItem("fm_token"); } catch {}
        document.cookie = "fm_token=; path=/; max-age=0";
        window.location.href = "/login";
      }
    }
    return res;
  };
}

export default function AuthGuard() {
  return null;
}
