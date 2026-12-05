export function workspaceParent(pathname: string) {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (path === "/" || path === "/dashboard") return null;
  if (path.startsWith("/invoices/")) return { href: "/invoices", label: "Invoices" };
  if (path.startsWith("/business/") || path === "/department/scrap") {
    return { href: "/business", label: "Business" };
  }
  return { href: "/dashboard", label: "Overview" };
}

// Root error recovery must work even when the router itself has unmounted.
// Use an in-app destination, not history.back(), which can be empty or escape
// staging. A real navigation also discards a stuck root boundary state.
export function recoveryHref(base: string, pathname: string) {
  const prefix = base.replace(/\/$/, "");
  const relative = prefix && (pathname === prefix || pathname.startsWith(`${prefix}/`))
    ? pathname.slice(prefix.length) || "/"
    : pathname;
  return `${prefix}${workspaceParent(relative)?.href ?? "/dashboard"}`;
}
