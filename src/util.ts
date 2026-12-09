import { useEffect, useState } from "react";

/* ---------- hash router ---------- */

export interface Route {
  path: string[];
  params: URLSearchParams;
}

function parseHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [p, q = ""] = raw.split("?");
  return { path: p.split("/").filter(Boolean).map(decodeURIComponent), params: new URLSearchParams(q) };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => {
      setRoute(parseHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export function href(path: string, params: Record<string, string | undefined> = {}): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return `#/${path}${s ? `?${s}` : ""}`;
}

/** Replace query params without a new history entry and without a scroll jump. */
export function setParams(path: string, params: Record<string, string | undefined>) {
  history.replaceState(null, "", href(path, params));
  window.dispatchEvent(new Event("paramchange"));
}

export function useParams(path: string): [URLSearchParams, (p: Record<string, string | undefined>) => void] {
  const [, force] = useState(0);
  useEffect(() => {
    const on = () => force((n) => n + 1);
    window.addEventListener("paramchange", on);
    return () => window.removeEventListener("paramchange", on);
  }, []);
  return [parseHash().params, (p) => setParams(path, p)];
}

/* ---------- formatting ---------- */

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en-US");

export const fmt = (n: number) => (Math.abs(n) >= 10000 ? compact.format(n) : full.format(n));
export const fmtFull = (n: number) => full.format(n);

export function fmtBytes(b: number): string {
  if (b >= 1e9) return `${(b / 1e9).toFixed(1)} GB`;
  if (b >= 1e6) return `${(b / 1e6).toFixed(1)} MB`;
  if (b >= 1e3) return `${(b / 1e3).toFixed(0)} KB`;
  return `${b} B`;
}

export function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

export function ago(iso: string | null): string {
  if (!iso) return "never";
  const days = (Date.now() - new Date(iso).getTime()) / 86400000;
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 45) return `${Math.round(days)} days ago`;
  if (days < 540) return `${Math.round(days / 30)} months ago`;
  return `${(days / 365).toFixed(1)} years ago`;
}

/* ---------- colors ----------
 * Categorical slots follow the entity, never its rank. Each language owns a
 * fixed slot, so a filter never repaints a language. Languages outside the
 * eight slots share the neutral "other" color.
 */
const LANGUAGE_SLOT: Record<string, number> = {
  Python: 1,
  Fortran: 2,
  "C++": 3,
  C: 4,
  "Jupyter Notebook": 5,
  Shell: 6,
  Java: 7,
  JavaScript: 8,
};

export function languageColor(lang: string): string {
  const slot = LANGUAGE_SLOT[lang];
  return slot ? `var(--series-${slot})` : "var(--series-other)";
}

/** Colors for line series: entity names map to slots in the order given by a stable list. */
export function seriesColor(index: number): string {
  return index < 8 ? `var(--series-${index + 1})` : "var(--series-other)";
}
