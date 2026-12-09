import { useState } from "react";
import { BarList } from "../components/Charts";
import type { Survey } from "../types";
import { fmtFull, href, useParams } from "../util";

export function Dependencies({ s }: { s: Survey }) {
  const [params, set] = useParams("dependencies");
  const eco = s.dependencies.find((e) => e.id === params.get("eco")) ?? s.dependencies[0];
  const [filter, setFilter] = useState("");
  if (!eco) return <p className="notice">No dependency data.</p>;
  const needle = filter.toLowerCase();
  const direct = eco.direct.filter((d) => d.name.toLowerCase().includes(needle));

  return (
    <>
      <nav className="tabs" aria-label="Ecosystems">
        {s.dependencies.map((e) => (
          <button key={e.id} className={e.id === eco.id ? "on" : ""} onClick={() => set({ eco: e.id })}>
            {e.label}
            <span className="muted"> {fmtFull(e.directDistinct || e.graphDistinct)}</span>
          </button>
        ))}
      </nav>
      <p className="muted">
        <strong>Direct</strong> dependencies come from manifests in any folder of the repository ({manifestHint(eco.id)}).{" "}
        <strong>Dependency graph</strong> counts come from the GitHub SBOM and include transitive packages.
      </p>
      <section className="grid-2">
        {eco.direct.length > 0 && (
          <BarList
            title={`Top direct dependencies: ${eco.label}`}
            items={eco.direct.map((d) => ({ label: d.name, value: d.count, href: href("projects", { dep: d.name }) }))}
          />
        )}
        {eco.graph.length > 0 && (
          <BarList
            title={`Dependency graph: ${eco.label}`}
            subtitle="Includes transitive packages"
            items={eco.graph.map((d) => ({ label: d.name, value: d.count }))}
          />
        )}
      </section>
      {eco.direct.length > 0 && (
        <section className="panel">
          <div className="panel-head">
            <h3>All direct dependencies ({fmtFull(eco.directDistinct)})</h3>
            <input type="search" placeholder="Filter packages" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
          <div className="table-scroll tall">
            <table className="data">
              <thead>
                <tr>
                  <th>Package</th>
                  <th className="num">Repos</th>
                  <th>Used by</th>
                </tr>
              </thead>
              <tbody>
                {direct.map((d) => (
                  <tr key={d.name}>
                    <td>
                      <a href={href("projects", { dep: d.name })}>{d.name}</a>
                    </td>
                    <td className="num">{d.count}</td>
                    <td className="used-by">
                      {d.repos.slice(0, 6).map((r, i) => (
                        <span key={r}>
                          {i > 0 && ", "}
                          <a href={href(`projects/${r}`)}>{r}</a>
                        </span>
                      ))}
                      {d.repos.length > 6 && <span className="muted"> and {d.repos.length - 6} more</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

function manifestHint(eco: string): string {
  return (
    {
      pypi: "pyproject.toml, setup.py, setup.cfg, requirements.txt, pip section of environment.yml",
      conda: "environment.yml",
      npm: "package.json",
      cmake: "find_package and FetchContent in CMakeLists.txt",
      cargo: "Cargo.toml",
      golang: "go.mod",
      maven: "pom.xml",
      nuget: "*.csproj",
      cran: "DESCRIPTION",
      julia: "Project.toml",
    }[eco] ?? "no manifest parser; graph only"
  );
}
