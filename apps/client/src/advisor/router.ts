import { useEffect, useState } from "react";

/** Minimal history router for the advisor workspace. */
export function navigate(to: string) {
  if (to === window.location.pathname) return;
  window.history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo({ top: 0 });
}

export function usePath(): string {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const on = () => setPath(window.location.pathname);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  return path;
}

export type Route =
  | { name: "list" }
  | { name: "new" }
  | { name: "case"; id: string }
  | { name: "edit"; id: string; step?: string }
  | { name: "notfound" };

export function match(path: string): Route {
  const p = path.replace(/\/+$/, "") || "/advisor";
  if (p === "/advisor") return { name: "list" };
  if (p === "/advisor/new") return { name: "new" };
  let m = /^\/advisor\/cases\/([\w-]+)$/.exec(p);
  if (m) return { name: "case", id: m[1]! };
  m = /^\/advisor\/cases\/([\w-]+)\/edit$/.exec(p);
  if (m) return { name: "edit", id: m[1]!, step: new URLSearchParams(window.location.search).get("step") ?? undefined };
  return { name: "notfound" };
}

/** <a> that navigates client-side but still works with cmd-click / new tab. */
export function linkProps(to: string) {
  return {
    href: to,
    onClick: (e: React.MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      navigate(to);
    },
  };
}
