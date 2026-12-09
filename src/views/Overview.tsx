import { BarList, LineChart, StatTile } from "../components/Charts";
import type { Survey } from "../types";
import { fmt, fmtBytes, fmtDate, href, languageColor, seriesColor } from "../util";

export function Overview({ s }: { s: Survey }) {
  const { meta, languages, trends, tools } = s;
  const pct = Math.round(meta.languageShareThreshold * 100);
  const dates = trends.snapshots.map((x) => x.date);
  const topLangs = languages.slice(0, 6).map((l) => l.name);
  const topPackages = s.dependencies
    .filter((e) => ["pypi", "conda", "npm", "cmake"].includes(e.id))
    .flatMap((e) => e.direct.slice(0, 40).map((d) => ({ ...d, eco: e.label })))
    .sort((a, b) => b.count - a.count);

  return (
    <>
      <section className="stats">
        <StatTile label="Active repositories" value={fmt(meta.counts.active)} note={`pushed since ${fmtDate(meta.snapshot.activeSince)}`} href={href("projects")} />
        <StatTile label="All public repositories" value={fmt(meta.counts.repos)} href={href("projects", { all: "1" })} />
        <StatTile label="Organizations" value={fmt(meta.orgs.length)} href={href("orgs")} />
        <StatTile label="Languages" value={fmt(meta.counts.languages)} href={href("languages")} />
        <StatTile label="Direct dependencies" value={fmt(meta.counts.packages)} note="distinct packages" href={href("dependencies")} />
        <StatTile label="Snapshots" value={fmt(meta.snapshotCount)} note={`latest ${fmtDate(meta.snapshot.date)}`} />
      </section>

      {trends.snapshots.length > 1 ? (
        <section className="grid-2">
          <LineChart
            title="Active repositories"
            subtitle="Across all organizations, at each snapshot"
            dates={dates}
            series={[{ name: "Active", color: seriesColor(0), values: trends.snapshots.map((x) => x.active) }]}
          />
          <LineChart
            title="Top languages over time"
            subtitle={`Active repos where the language is at least ${pct}% of the code`}
            dates={dates}
            series={topLangs.map((l) => ({ name: l, color: languageColor(l), values: trends.languages[l] ?? [] }))}
          />
        </section>
      ) : (
        <p className="notice">
          Trend charts appear after the second snapshot. Run <code>npm run snapshot</code> again later to add one.
        </p>
      )}

      <section className="grid-2">
        <BarList
          title="Languages"
          subtitle={`Active repos where the language is at least ${pct}% of the code`}
          items={languages.map((l) => ({
            label: l.name,
            value: l.repoCount,
            href: href(`languages/${encodeURIComponent(l.name)}`),
            detail: (
              <div className="muted">
                primary in {l.primary} · {fmtBytes(l.bytes)}
              </div>
            ),
          }))}
        />
        <BarList
          title="Active repositories by organization"
          items={meta.orgs
            .filter((o) => o.active > 0)
            .sort((a, b) => b.active - a.active)
            .map((o) => ({ label: o.login, value: o.active, href: href("projects", { org: o.login }), detail: <div className="muted">{o.group}</div> }))}
        />
        <BarList
          title="Most used packages"
          subtitle="Direct dependencies in root manifests (PyPI, conda, npm, CMake)"
          items={dedupe(topPackages).map((d) => ({
            label: d.name,
            value: d.count,
            href: href("projects", { dep: d.name }),
            detail: <div className="muted">{d.eco}</div>,
          }))}
        />
        <BarList
          title="Build, CI and documentation tools"
          subtitle="From files at the repository root"
          items={[...tools]
            .sort((a, b) => b.count - a.count)
            .map((t) => ({ label: t.name, value: t.count, href: href("projects", { tool: t.name }), detail: <div className="muted">{t.category}</div> }))}
        />
      </section>
    </>
  );
}

function dedupe<T extends { name: string; count: number }>(items: T[]): T[] {
  const seen = new Map<string, T>();
  for (const i of items) {
    const cur = seen.get(i.name);
    if (!cur || cur.count < i.count) seen.set(i.name, i);
  }
  return [...seen.values()].sort((a, b) => b.count - a.count);
}
